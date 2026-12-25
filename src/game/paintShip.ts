import type { ModelLibrary } from '@/view/ModelLibrary';

import { NEONS, PAINTS } from './liveries';

/** Defines or changes a paint of the library from the choices in the workshop. */
export function paintShip(
  library: ModelLibrary,
  name: string,
  paintId: string,
  neonId: string,
): void {
  const paint = PAINTS[paintId] ?? PAINTS.ceramic;
  const neon = NEONS[neonId] ?? NEONS.ice;
  if (!paint || !neon) return;
  library.definePaint(name, {
    primary: paint.primary,
    secondary: paint.secondary,
    accent: paint.accent,
    strip: neon.color,
  });
}
