import cracksUrl from '@assets/ui/art/cracks.webp?url';
import galaxyUrl from '@assets/ui/art/galaxy.webp?url';
import logoUrl from '@assets/ui/art/logo.webp?url';
import titleUrl from '@assets/ui/art/title.webp?url';

import { el } from './dom';

/** Large pictures of the interface. */
export const PICTURES = {
  cracks: cracksUrl,
  galaxy: galaxyUrl,
  logo: logoUrl,
  title: titleUrl,
} as const;

const glyphs = byId(
  import.meta.glob<string>('../../assets/ui/glyphs/*.webp', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const items = byId(
  import.meta.glob<string>('../../assets/ui/items/*.webp', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const systems = byId(
  import.meta.glob<string>('../../assets/ui/systems/*.webp', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const portraits = byId(
  import.meta.glob<string>('../../assets/ui/portraits/*.webp', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);

// Only addresses: each of these is loaded by the screen that shows it. Any of them may be missing.
const missions = byId(
  import.meta.glob<string>('../../assets/ui/missions/*.avif', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const missionThumbs = byId(
  import.meta.glob<string>('../../assets/ui/missions/thumbs/*.avif', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const bosses = byId(
  import.meta.glob<string>('../../assets/ui/bosses/*.webp', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);

/** Light of each star system: the rim around its boss, and the glow behind it. */
const SYSTEM_COLOURS: Readonly<Record<string, string>> = {
  heliosReach: '#ffc65c',
  cryoVeil: '#86bdff',
  emberForge: '#ff8a3d',
  verdantMaw: '#86e05a',
  prismExpanse: '#d3c8ff',
  ironGraveyard: '#93a2ff',
  tempestCrown: '#63d6e8',
  binaryRift: '#b991ff',
  citadelLine: '#ffd8a0',
  nullCrown: '#ff9d52',
};

/** One rule per glyph, so the picture data is in the page once and not in every icon. */
const glyphRules = document.createElement('style');
glyphRules.textContent = [...glyphs]
  .map(([id, url]) => `.glyph-${id}{-webkit-mask-image:url("${url}");mask-image:url("${url}")}`)
  .join('\n');
document.head.append(glyphRules);

/** One-colour icon that takes the text colour. The id is that of the game data, `pulseCannon`. */
export function glyph(id: string, className = ''): HTMLElement {
  const node = el('i', `glyph glyph-${id} ${className}`);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

/** Whether there is an icon for this id. */
export function hasGlyph(id: string): boolean {
  return glyphs.has(id);
}

/** Rendered picture of a weapon, canister, ship part or resource. */
export function itemPicture(id: string, className = ''): HTMLImageElement {
  return picture(items.get(id), `item-picture ${className}`);
}

/** Picture of a star system, by the id of the chapter; `unknown` for one without a route. */
export function systemPicture(id: string, className = ''): HTMLImageElement {
  return picture(systems.get(id) ?? systems.get('unknown'), `system-picture ${className}`);
}

/** Colour of the light in a star system, by the id of the chapter. */
export function systemColour(id: string): string {
  return SYSTEM_COLOURS[id] ?? '#a8dcec';
}

/** Address of the picture of a mission, `3-2` or `endless`, or null when there is none. */
export function missionPictureUrl(id: string): string | null {
  return missions.get(id) ?? null;
}

/** The same picture for a list. The large one fills a screen and takes long to decode. */
export function missionThumbUrl(id: string): string | null {
  return missionThumbs.get(id) ?? null;
}

/** Address of the cut-out of the boss of a chapter, or null when there is none. */
export function bossPictureUrl(chapter: number): string | null {
  return bosses.get(String(chapter)) ?? null;
}

/** Large pictures shown last. Held here, so the browser has them at hand when a screen comes back. */
const recent = new Map<string, HTMLImageElement>();
const MOST_RECENT = 20;

/**
 * A large picture, loaded only now. Its place on the page is fixed by its class; it fades in once
 * it is decoded, and at once when it was shown a moment ago. `onSettled` tells whether it came.
 */
export function latePicture(
  url: string,
  className: string,
  onSettled: (isShown: boolean) => void = () => undefined,
): HTMLImageElement {
  const image = picture(url, `late-picture ${className}`);
  recent.delete(url);
  recent.set(url, image);
  for (const old of recent.keys()) {
    if (recent.size <= MOST_RECENT) break;
    recent.delete(old);
  }
  if (image.complete && image.naturalWidth > 0) {
    // From memory: an empty frame in between would be seen as a flicker.
    image.decoding = 'sync';
    image.classList.add('is-ready', 'is-instant');
    queueMicrotask(() => {
      onSettled(true);
    });
    return image;
  }
  image.decode().then(
    () => {
      image.classList.add('is-ready');
      onSettled(true);
    },
    () => {
      onSettled(false);
    },
  );
  return image;
}

/** Address of the portrait of a radio speaker, or undefined for an unknown one. */
export function portraitUrl(speaker: string): string | undefined {
  return portraits.get(speaker);
}

/** Portrait of a radio speaker. */
export function portrait(speaker: string, className = ''): HTMLImageElement {
  return picture(portraitUrl(speaker), `portrait ${className}`);
}

/** Loads and decodes the pictures that would otherwise appear late when a screen opens. */
export async function preloadPictures(): Promise<void> {
  const urls = [...Object.values(PICTURES), ...systems.values(), ...portraits.values()];
  await Promise.all(
    urls.map(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode().catch(() => undefined);
    }),
  );
}

function picture(url: string | undefined, className: string): HTMLImageElement {
  const image = el('img', className);
  image.alt = '';
  image.draggable = false;
  image.decoding = 'async';
  if (url) image.src = url;
  return image;
}

/** Files are named in snake_case, ids are in camelCase. */
function byId(files: Readonly<Record<string, string>>): Map<string, string> {
  return new Map(
    Object.entries(files).map(([path, url]) => {
      const name = path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.'));
      return [name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()), url];
    }),
  );
}
