import { describe, expect, it } from 'vitest';

import { fetchModel, packedUrl, packModel, unpackModel } from './modelPacking';

const files = import.meta.glob<string>('../../assets/models/*.glb', {
  query: '?inline',
  import: 'default',
});

async function read(path: string): Promise<Uint8Array> {
  const url = await files[path]?.();
  if (url === undefined) throw new Error(`No model ${path}`);
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

const isEqual = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

describe('packed models', () => {
  const names = Object.keys(files);

  it('come back byte for byte', async () => {
    expect(names.length).toBeGreaterThan(20);
    for (const name of names) {
      const glb = await read(name);
      expect(isEqual(unpackModel(packModel(glb)), glb), name).toBe(true);
    }
  });

  it('take much less room in the page', async () => {
    const name = '../../assets/models/boss_leviathan.glb';
    const glb = await read(name);
    const url = await packedUrl(glb);
    expect(url.length).toBeLessThan(((glb.length * 4) / 3) * 0.65);
    expect(isEqual(await fetchModel(url), glb)).toBe(true);
  });
});
