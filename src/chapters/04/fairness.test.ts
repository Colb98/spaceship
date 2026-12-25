import { expect, it } from 'vitest';

import { findSurprises } from '../05/surprises';
import { CHAPTER_4 } from './missions';

it.each(CHAPTER_4.map((def) => [def.id, def] as const))(
  '%s hurts badly only where it drew a red shape',
  (_id, def) => {
    expect(findSurprises(def)).toEqual([]);
  },
  30_000,
);
