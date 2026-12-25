import type { MissionDef } from '@/gameplay/Mission';

import { aces } from './aces';
import { anchors } from './anchors';
import { crossing } from './crossing';
import { eclipse } from './eclipse';
import { fleet } from './fleet';

/** Null Crown: gravity that flings whoever dares, and time that slows down for all others. */
export const CHAPTER_10: readonly MissionDef[] = [crossing, aces, fleet, anchors, eclipse];
