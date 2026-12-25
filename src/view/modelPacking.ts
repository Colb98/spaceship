/**
 * Rearranges the bytes of a GLB so that it compresses to about 40 percent, without losing any.
 *
 * Neighbouring vertices lie close together. Stored as differences to the vertex before, with all
 * first bytes in a row, then all second bytes, a mesh becomes long runs of small numbers. The
 * build packs every model this way (see vite.config.ts); `unpackModel` undoes it at load time.
 */

/** Start of the address of a packed model inside the page. */
export const PACKED_PREFIX = 'data:model/x-packed;base64,';
/** End of the address of a packed model that is a file of its own, in the web build. */
export const PACKED_SUFFIX = '.pack';

interface Gltf {
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number }[];
  bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[];
}

/** Bytes of one vertex or index in a buffer view, as numbers of the same size. */
interface Layout {
  start: number;
  rows: number;
  /** Numbers in a row, and bytes in a number: 1, 2 or 4. */
  columns: number;
  size: number;
}

const SIZES: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4 };

const HEADER = 12;
const CHUNK_HEADER = 8;

function readLayouts(glb: Uint8Array): Layout[] {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLength = view.getUint32(HEADER, true);
  const jsonStart = HEADER + CHUNK_HEADER;
  const json = new TextDecoder().decode(glb.subarray(jsonStart, jsonStart + jsonLength));
  const { accessors = [], bufferViews = [] } = JSON.parse(json) as Gltf;
  const binary = jsonStart + jsonLength + CHUNK_HEADER;
  return bufferViews.flatMap((entry, index) => {
    const users = accessors.filter(({ bufferView }) => bufferView === index);
    const size = SIZES[users[0]?.componentType ?? 0];
    // Floats, pictures and views that mix several kinds of numbers stay as they are.
    if (size === undefined || users.some(({ componentType }) => SIZES[componentType] !== size)) {
      return [];
    }
    // Indices come in threes: each corner is compared with the same corner of the last triangle.
    const stride = entry.byteStride ?? size * 3;
    if (stride % size !== 0) return [];
    const rows = Math.floor(entry.byteLength / stride);
    return [{ start: binary + (entry.byteOffset ?? 0), rows, columns: stride / size, size }];
  });
}

/** Difference as a small positive number: 0, -1, 1, -2, 2 become 0, 1, 2, 3, 4. */
const zigzag = (value: number, bits: number): number => {
  const signed = (value << (32 - bits)) >> (32 - bits);
  return (signed << 1) ^ (signed >> 31);
};
const unzigzag = (value: number): number => (value >>> 1) ^ -(value & 1);

function readNumber(bytes: Uint8Array, at: number, size: number): number {
  let value = 0;
  for (let b = 0; b < size; b++) value |= (bytes[at + b] ?? 0) << (8 * b);
  return value;
}

export function packModel(glb: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(glb);
  for (const { start, rows, columns, size } of readLayouts(glb)) {
    const stride = columns * size;
    for (let c = 0; c < columns; c++) {
      let before = 0;
      for (let r = 0; r < rows; r++) {
        const value = readNumber(glb, start + r * stride + c * size, size);
        const step = zigzag(value - before, size * 8);
        before = value;
        for (let b = 0; b < size; b++) out[start + (c * size + b) * rows + r] = step >>> (8 * b);
      }
    }
  }
  return out;
}

export function unpackModel(packed: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(packed);
  for (const { start, rows, columns, size } of readLayouts(packed)) {
    const stride = columns * size;
    const mask = size === 4 ? -1 : (1 << (8 * size)) - 1;
    for (let c = 0; c < columns; c++) {
      let value = 0;
      for (let r = 0; r < rows; r++) {
        let step = 0;
        for (let b = 0; b < size; b++) {
          step |= (packed[start + (c * size + b) * rows + r] ?? 0) << (8 * b);
        }
        value += unzigzag(step & mask);
        const at = start + r * stride + c * size;
        for (let b = 0; b < size; b++) out[at + b] = value >> (8 * b);
      }
    }
  }
  return out;
}

/** A packed and compressed model. For the build. */
export async function packedFile(glb: Uint8Array): Promise<Uint8Array> {
  const body = new Blob([packModel(glb)]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(body).arrayBuffer());
}

/** The same as an address, to be written into the page. For the standalone build. */
export async function packedUrl(glb: Uint8Array): Promise<string> {
  const bytes = await packedFile(glb);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32_768) {
    text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  }
  return PACKED_PREFIX + btoa(text);
}

/** Loads a model from its address, packed or not. */
export async function fetchModel(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}: ${String(response.status)}`);
  const isPacked = url.startsWith(PACKED_PREFIX) || url.endsWith(PACKED_SUFFIX);
  if (!isPacked) return new Uint8Array(await response.arrayBuffer());
  if (!response.body) throw new Error('This model is empty');
  const inflated = response.body.pipeThrough(new DecompressionStream('deflate'));
  return unpackModel(new Uint8Array(await new Response(inflated).arrayBuffer()));
}
