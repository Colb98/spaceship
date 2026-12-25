// Runs in headless Chrome: fetches footage, draws frames and hands them back to finish.mjs.
import { Compositor } from './compositor.mjs';

const state = { lost: new Set() };

async function loadFont() {
  const face = new FontFace('Saira', "url('/font.woff2') format('woff2')", {
    weight: '100 900',
    stretch: '50% 125%',
  });
  document.fonts.add(await face.load());
}

/** Stands in for a picture that has not been filmed: unmistakable, but no reason to stop. */
function slate(shot, index) {
  const canvas = new OffscreenCanvas(1920, 1080);
  const c = canvas.getContext('2d');
  c.fillStyle = '#20262b';
  c.fillRect(0, 0, 1920, 1080);
  c.strokeStyle = '#2b343b';
  c.lineWidth = 34;
  for (let x = -1080; x < 1920; x += 120) {
    c.beginPath();
    c.moveTo(x + ((index * 2) % 120), 1080);
    c.lineTo(x + 1080 + ((index * 2) % 120), 0);
    c.stroke();
  }
  c.fillStyle = '#cfd8dd';
  c.textAlign = 'center';
  c.font = '700 110px Saira';
  c.fillText(shot.toUpperCase(), 960, 330);
  c.font = '500 46px Saira';
  c.fillText(`FOOTAGE MISSING   ${String(index).padStart(5, '0')}`, 960, 410);
  return canvas;
}

function has(shot, index) {
  const ranges = state.footage[shot];
  return ranges?.some(([from, to]) => index >= from && index <= to) ?? false;
}

/** A picture of a shot. Beyond the end of a clip the last existing one stands still. */
async function fetchPicture({ clip, index, beyond }) {
  const name = clip.shot;
  if (beyond) while (index > clip.from && !has(name, index)) index--;
  if (!has(name, index)) return slate(name, index);
  const response = await fetch(`/footage/${name}/${index}`);
  if (!response.ok) {
    state.lost.add(`${name} ${index}`);
    return slate(name, index);
  }
  return createImageBitmap(await response.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
}

/** All footage of a frame, ready to be drawn. */
const fetchLayers = (frame) =>
  Promise.all(
    state.compositor.cues
      .layersAt(frame)
      .map(async (layer) => ({ ...layer, picture: await fetchPicture(layer) })),
  );

/**
 * When the GPU is busy Chrome may drop the graphics contexts of a page. Everything drawn after
 * that is black, without an error, so ask before a picture is handed over. Canvas 2D may have
 * restored itself by then, empty: the event is remembered.
 */
function watch(canvas) {
  for (const name of ['webglcontextlost', 'contextlost'])
    canvas.addEventListener(name, () => {
      state.isLost = true;
    });
}

function checkContexts(...more) {
  const contexts = [state.compositor.gl, ...state.compositor.contexts2d(), ...more];
  if (state.isLost || contexts.some((context) => context.isContextLost?.()))
    throw new Error('CONTEXT_LOST');
}

const drawFrame = (frame, layers) => {
  state.compositor.render(frame, layers);
  for (const { picture } of layers) picture.close?.();
};

const toBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Frame could not be encoded'))),
      type,
      quality,
    );
  });

window.finish = {
  async open({ timeline, width, height, clean, footage, callouts }) {
    await loadFont();
    state.footage = footage;
    state.canvas = document.createElement('canvas');
    document.body.append(state.canvas);
    state.compositor = new Compositor(state.canvas, timeline, {
      width,
      height,
      clean,
      callouts,
    });
    watch(state.canvas);
    for (const { canvas } of state.compositor.contexts2d()) watch(canvas);
    return state.compositor.cues.length;
  },

  /** Draws the frames and posts each to /frame/<number>. */
  async render(frames, { type, quality }) {
    const pictures = new Map();
    const ahead = (index) => {
      for (let i = index; i < Math.min(frames.length, index + 3); i++)
        if (!pictures.has(frames[i])) pictures.set(frames[i], fetchLayers(frames[i]));
    };
    const sent = [];
    for (const [index, frame] of frames.entries()) {
      ahead(index);
      const layers = await pictures.get(frame);
      pictures.delete(frame);
      drawFrame(frame, layers);
      const blob = await toBlob(state.canvas, type, quality);
      checkContexts();
      sent.push(
        fetch(`/frame/${frame}`, { method: 'POST', body: blob }).then((response) => {
          if (!response.ok) throw new Error(`Frame ${frame} was not saved`);
        }),
      );
      if (sent.length > 2) await sent.shift();
    }
    await Promise.all(sent);
    const error = state.compositor.gl.getError();
    if (error) throw new Error(`WebGL error ${error}`);
    return [...state.lost];
  },

  /** Puts frames on a labelled sheet and posts it to /sheet/<number>. */
  async sheet(number, frames, { columns, cell }) {
    const { cues } = state.compositor;
    const tall = Math.round((cell * 9) / 16);
    const row = tall + 26;
    const canvas = document.createElement('canvas');
    canvas.width = columns * (cell + 8) + 8;
    canvas.height = Math.ceil(frames.length / columns) * row + 8;
    const c = canvas.getContext('2d');
    watch(canvas);
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#15191c';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.font = '500 17px Saira';
    for (const [index, frame] of frames.entries()) {
      drawFrame(frame, await fetchLayers(frame));
      const x = 8 + (index % columns) * (cell + 8);
      const y = 8 + Math.floor(index / columns) * row;
      c.drawImage(state.canvas, x, y, cell, tall);
      c.fillStyle =
        Math.abs((frame / cues.framesPerBeat) % 1) < 0.02 || (frame / cues.framesPerBeat) % 1 > 0.98
          ? '#ffffff'
          : '#93a3ad';
      c.fillText(cues.label(frame), x + 2, y + tall + 18);
    }
    const blob = await toBlob(canvas, 'image/jpeg', 0.92);
    checkContexts(c);
    await fetch(`/sheet/${number}`, { method: 'POST', body: blob });
  },
};
