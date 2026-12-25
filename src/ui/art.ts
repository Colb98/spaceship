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
