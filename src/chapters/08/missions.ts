import type { MissionDef } from '@/gameplay/Mission';

import { gates } from './gates';
import { hunt } from './hunt';
import { rifts } from './rifts';
import { tides } from './tides';
import { weaver } from './weaver';

/** Binary Rift: two suns, cracks in space, and a pull that never stays the same. */
export const CHAPTER_8: readonly MissionDef[] = [gates, tides, rifts, hunt, weaver];
