import type { MissionDef } from '@/gameplay/Mission';

import { bombers } from './bombers';
import { boss } from './boss';
import { convoy } from './convoy';
import { smelters } from './smelters';
import { wave } from './wave';

/** Chapter 3, Ember Forge: solar storms that burn everything outside the shadows. */
export const CHAPTER_3: readonly MissionDef[] = [convoy, bombers, smelters, wave, boss];
