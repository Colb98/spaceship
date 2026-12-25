import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { CHAPTER_1 } from './missions';

it('the bot can beat the Broodmother on easy', () => {
  expectWinnable(CHAPTER_1.find(({ kind }) => kind === 'boss') ?? raise(), ['easy']);
}, 60_000);

function raise(): never {
  throw new Error('Chapter 1 has no boss');
}
