import type { MissionDef } from '@/gameplay/Mission';

import { boss } from './boss';
import { infection } from './infection';
import { nests } from './nests';
import { samples } from './samples';
import { tunnel } from './tunnel';

/** Chapter 4, Verdant Maw: spores that eat the ship, and flight inside living things. */
export const CHAPTER_4: readonly MissionDef[] = [nests, samples, infection, tunnel, boss];
