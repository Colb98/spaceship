import { expect, it } from 'vitest';

import { findSurprises } from '../05/surprises';
import { CHAPTER_7 } from './missions';

it.each(CHAPTER_7.map((def) => [def.id, def] as const))(
  '%s hurts badly only where it drew a red shape',
  (_id, def) => {
    expect(findSurprises(def)).toEqual([]);
  },
  30_000,
);
