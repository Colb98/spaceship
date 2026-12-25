import type { MissionDef } from '@/gameplay/Mission';

import { boss } from './boss';
import { hunt } from './hunt';
import { jammers } from './jammers';
import { rescue } from './rescue';
import { signals } from './signals';

/** Chapter 2, Cryo Veil: poor visibility, radar pulses, and hunters that hide in the fog. */
export const CHAPTER_2: readonly MissionDef[] = [signals, rescue, hunt, jammers, boss];
