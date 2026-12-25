import { expect, it } from 'vitest';

import { findSurprises } from './surprises';
import { CHAPTER_5 } from './missions';

it.each(CHAPTER_5.map((def) => [def.id, def] as const))(
  '%s hurts badly only where it drew a red shape',
  (_id, def) => {
    expect(findSurprises(def)).toEqual([]);
  },
  30_000,
);
