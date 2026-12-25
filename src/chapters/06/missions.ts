import type { MissionDef } from '@/gameplay/Mission';

import { boss } from './boss';
import { mothership } from './mothership';
import { salvage } from './salvage';
import { station } from './station';
import { swarm } from './swarm';

/** Chapter 6, Iron Graveyard: narrow flight through dead hulls, and a star like a lighthouse. */
export const CHAPTER_6: readonly MissionDef[] = [mothership, salvage, swarm, station, boss];
