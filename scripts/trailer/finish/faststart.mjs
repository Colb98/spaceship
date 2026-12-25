// Moves the index (moov) of an MP4 in front of the picture data, so that players and web pages
// can start before the whole file has arrived. Blender writes it at the end.
import { open, rename, stat } from 'node:fs/promises';

async function topBoxes(handle, size) {
  const boxes = [];
  const head = Buffer.alloc(16);
  for (let at = 0; at < size;) {
    await handle.read(head, 0, 16, at);
    let length = head.readUInt32BE(0);
    if (length === 1) length = Number(head.readBigUInt64BE(8));
    if (length === 0) length = size - at;
    boxes.push({ type: head.toString('latin1', 4, 8), at, length });
    at += length;
  }
  return boxes;
}

/** Adds `shift` to all chunk offsets inside a moov box. */
function shiftOffsets(moov, shift) {
  const containers = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);
  const walk = (from, to) => {
    for (let at = from; at < to;) {
      const length = moov.readUInt32BE(at);
      const type = moov.toString('latin1', at + 4, at + 8);
      if (containers.has(type)) walk(at + 8, at + length);
      if (type === 'stco') {
        const count = moov.readUInt32BE(at + 12);
        for (let i = 0; i < count; i++) {
          const place = at + 16 + i * 4;
          moov.writeUInt32BE(moov.readUInt32BE(place) + shift, place);
        }
      }
      if (type === 'co64') {
        const count = moov.readUInt32BE(at + 12);
        for (let i = 0; i < count; i++) {
          const place = at + 16 + i * 8;
          moov.writeBigUInt64BE(moov.readBigUInt64BE(place) + BigInt(shift), place);
        }
      }
      at += length;
    }
  };
  walk(0, moov.length);
}

/** Rewrites the file in place when its index is not in front; returns its size. */
export async function moveIndexToFront(path) {
  const { size } = await stat(path);
  const source = await open(path, 'r');
  const boxes = await topBoxes(source, size);
  const moovBox = boxes.find((box) => box.type === 'moov');
  const mdatBox = boxes.find((box) => box.type === 'mdat');
  if (!moovBox || !mdatBox) throw new Error(`${path} is not a complete MP4`);
  if (moovBox.at < mdatBox.at) {
    await source.close();
    return size;
  }
  const moov = Buffer.alloc(moovBox.length);
  await source.read(moov, 0, moov.length, moovBox.at);
  shiftOffsets(moov, moov.length);
  const target = await open(`${path}.part`, 'w');
  const chunk = Buffer.alloc(1 << 24);
  const copy = async (from, length) => {
    for (let done = 0; done < length;) {
      const { bytesRead } = await source.read(
        chunk,
        0,
        Math.min(chunk.length, length - done),
        from + done,
      );
      await target.write(chunk, 0, bytesRead);
      done += bytesRead;
    }
  };
  await copy(0, mdatBox.at);
  await target.write(moov);
  for (const box of boxes)
    if (box.at >= mdatBox.at && box !== moovBox) await copy(box.at, box.length);
  await source.close();
  await target.close();
  await rename(`${path}.part`, path);
  return size;
}
